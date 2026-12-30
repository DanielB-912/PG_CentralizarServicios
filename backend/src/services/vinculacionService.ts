import pool from '../config/db';
import { VinculacionModel } from '../models/VinculacionModel';
import { TransaccionModel } from '../models/TransaccionModel';
import { PrestadorModel } from '../models/PrestadorModel';
import { SolicitudModel } from '../models/SolicitudModel';
import { ConfiguracionModel } from '../models/ConfiguracionModel';

export class VinculacionService {
  static async aceptarOferta(id_solicitud: number, id_prestador: number, monto_ofertado: number, id_oferta?: number): Promise<{ id_vinculacion: number, telefono_prestador: string, cliente_telefono: string, cliente_nombres: string, cliente_apellidos: string, latitud: number, longitud: number, direccion: string, nuevo_saldo: number, saldo: number, comision_aplicada: number }> {
    const connection = await pool.getConnection();
    
    try {
      await connection.beginTransaction();

      // 1. Consulta la tasa de comisión configurada
      const tasa = await ConfiguracionModel.getTasaComision();

      // 2. Calcula monto_comision
      const monto_comision = parseFloat(((monto_ofertado * tasa) / 100).toFixed(2));

      // 3. Verifica saldo del prestador
      // Reutilizamos el query o hacemos una consulta en la transaccion para bloquear la fila si es necesario.
      const [prestadorRows] = await connection.execute<any[]>(
        `SELECT p.saldo, u.telefono FROM prestadores p
         INNER JOIN usuarios u ON p.id_usuario = u.id_usuario 
         WHERE p.id_prestador = ? FOR UPDATE`,
        [id_prestador]
      );

      if (prestadorRows.length === 0) {
        throw new Error("Prestador no encontrado.");
      }

      const saldo_actual = parseFloat(prestadorRows[0].saldo);
      const telefono_prestador = prestadorRows[0].telefono;

      // Allow negative balance instead of throwing an error for insufficient funds
      const saldo_posterior = parseFloat((saldo_actual - monto_comision).toFixed(2));

      // 4. Si cumple: resta saldo en prestadores
      await connection.execute(
        `UPDATE prestadores SET saldo = ? WHERE id_prestador = ?`,
        [saldo_posterior, id_prestador]
      );

      // inserta en vinculaciones
      const id_vinculacion = await VinculacionModel.createWithTransaction({
        id_solicitud,
        id_prestador,
        valor_acordado: monto_ofertado,
        comision_aplicada: monto_comision,
        tasa_porcentaje: tasa
      }, connection);

      // crea registro en transacciones
      await TransaccionModel.createWithTransaction({
        id_vinculacion,
        id_prestador,
        tipo_transaccion: 'DEBITO_COMISION',
        monto: monto_comision,
        saldo_anterior: saldo_actual,
        saldo_posterior: saldo_posterior
      }, connection);

      // actualiza estado de la solicitud
      await connection.execute(
        `UPDATE solicitudes SET estado_solicitud = 'VINCULADA' WHERE id_solicitud = ?`,
        [id_solicitud]
      );

      // actualiza estado de la oferta seleccionada a ACEPTADA y las demás a NO_SELECCIONADA
      let targetOfertaId = id_oferta;
      if (!targetOfertaId) {
        const [ofertaRows] = await connection.execute<any[]>(
          `SELECT id_oferta FROM ofertas WHERE id_solicitud = ? AND id_prestador = ? ORDER BY fecha_oferta DESC LIMIT 1`,
          [id_solicitud, id_prestador]
        );
        if (ofertaRows.length > 0) {
          targetOfertaId = ofertaRows[0].id_oferta;
        }
      }

      if (targetOfertaId) {
        await connection.execute(
          `UPDATE ofertas SET estado_oferta = 'ACEPTADA' WHERE id_oferta = ?`,
          [targetOfertaId]
        );
        await connection.execute(
          `UPDATE ofertas 
           SET estado_oferta = 'NO_SELECCIONADA' 
           WHERE id_solicitud = ? AND id_oferta != ? AND estado_oferta IN ('PENDIENTE', 'ENVIADA', 'CONTRAOFERTADA')`,
          [id_solicitud, targetOfertaId]
        );
      } else {
        await connection.execute(
          `UPDATE ofertas SET estado_oferta = 'ACEPTADA' WHERE id_solicitud = ? AND id_prestador = ?`,
          [id_solicitud, id_prestador]
        );
        await connection.execute(
          `UPDATE ofertas 
           SET estado_oferta = 'NO_SELECCIONADA' 
           WHERE id_solicitud = ? AND id_prestador != ? AND estado_oferta IN ('PENDIENTE', 'ENVIADA', 'CONTRAOFERTADA')`,
          [id_solicitud, id_prestador]
        );
      }

      // get client's full details and location
      const [clienteRows] = await connection.execute<any[]>(
        `SELECT u_cli.telefono, u_cli.nombres, u_cli.apellidos, s.ubicacion_lat as latitud, s.ubicacion_lng as longitud, s.descripcion as direccion 
         FROM solicitudes s 
         JOIN usuarios u_cli ON s.id_cliente = u_cli.id_usuario 
         WHERE s.id_solicitud = ?`,
        [id_solicitud]
      );
      
      const clientData = clienteRows.length > 0 ? clienteRows[0] : {};

      await connection.commit();
      return { 
        id_vinculacion,
        telefono_prestador, 
        cliente_telefono: clientData.telefono || '',
        cliente_nombres: clientData.nombres || '',
        cliente_apellidos: clientData.apellidos || '',
        latitud: clientData.latitud || 0,
        longitud: clientData.longitud || 0,
        direccion: clientData.direccion || '',
        nuevo_saldo: saldo_posterior,
        saldo: saldo_posterior,
        comision_aplicada: monto_comision
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  static async recargarSaldo(id_prestador: number, monto: number): Promise<{ saldo_posterior: number }> {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [prestadorRows] = await connection.execute<any[]>(
        `SELECT saldo FROM prestadores WHERE id_prestador = ? FOR UPDATE`,
        [id_prestador]
      );

      if (prestadorRows.length === 0) {
        throw new Error("Prestador no encontrado.");
      }

      const saldo_actual = parseFloat(prestadorRows[0].saldo);
      const saldo_posterior = parseFloat((saldo_actual + monto).toFixed(2));

      await connection.execute(
        `UPDATE prestadores SET saldo = ? WHERE id_prestador = ?`,
        [saldo_posterior, id_prestador]
      );

      await TransaccionModel.createWithTransaction({
        id_prestador,
        tipo_transaccion: 'RECARGA_SALDO',
        monto,
        saldo_anterior: saldo_actual,
        saldo_posterior: saldo_posterior
      }, connection);

      await connection.commit();
      return { saldo_posterior };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  static async cerrarVinculacion(
    id_vinculacion: number,
    id_usuario: number,
    completado: boolean,
    observacion?: string,
    evidencia_url?: string | null
  ): Promise<{ estado_vinculacion: 'COMPLETADA' | 'CANCELADA'; auditoria_pendiente: number }> {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [prestadorRows] = await connection.execute<any[]>(
        `SELECT id_prestador FROM prestadores WHERE id_usuario = ?`,
        [id_usuario]
      );
      if (prestadorRows.length === 0) {
        const err: any = new Error('No se encontró el perfil de prestador.');
        err.statusCode = 403;
        throw err;
      }
      const id_prestador_usuario = Number(prestadorRows[0].id_prestador);

      const [vincRows] = await connection.execute<any[]>(
        `SELECT id_vinculacion, id_solicitud, id_prestador, estado_vinculacion, fecha_cierre_prestador
         FROM vinculaciones WHERE id_vinculacion = ? FOR UPDATE`,
        [id_vinculacion]
      );

      if (vincRows.length === 0) {
        const err: any = new Error('Vinculación no encontrada.');
        err.statusCode = 404;
        throw err;
      }

      const vinculacion = vincRows[0];
      if (Number(vinculacion.id_prestador) !== id_prestador_usuario) {
        const err: any = new Error('No tienes permisos para cerrar esta vinculación.');
        err.statusCode = 403;
        throw err;
      }

      if (vinculacion.estado_vinculacion !== 'ACTIVA' || vinculacion.fecha_cierre_prestador !== null) {
        const err: any = new Error('Esta vinculación ya fue cerrada anteriormente.');
        err.statusCode = 400;
        throw err;
      }

      const cleanObs = observacion ? observacion.trim() : '';

      if (!completado) {
        if (!cleanObs) {
          const err: any = new Error('Debes ingresar una observación explicando por qué no se completó el trabajo.');
          err.statusCode = 400;
          throw err;
        }
        if (!evidencia_url) {
          const err: any = new Error('Debes adjuntar una evidencia (imagen o PDF) cuando el servicio no se completó.');
          err.statusCode = 400;
          throw err;
        }
      }

      const nuevoEstadoVinculacion: 'COMPLETADA' | 'CANCELADA' = completado ? 'COMPLETADA' : 'CANCELADA';
      const auditoriaPendiente = completado ? 0 : 1;
      const nuevoEstadoSolicitud = completado ? 'FINALIZADA' : 'CANCELADA';

      await connection.execute(
        `UPDATE vinculaciones
         SET estado_vinculacion = ?,
             observacion_prestador = ?,
             evidencia_cierre_url = ?,
             fecha_cierre_prestador = NOW(),
             auditoria_pendiente = ?
         WHERE id_vinculacion = ?`,
        [nuevoEstadoVinculacion, cleanObs || null, evidencia_url || null, auditoriaPendiente, id_vinculacion]
      );

      await connection.execute(
        `UPDATE solicitudes SET estado_solicitud = ? WHERE id_solicitud = ?`,
        [nuevoEstadoSolicitud, vinculacion.id_solicitud]
      );

      await connection.commit();
      return { estado_vinculacion: nuevoEstadoVinculacion, auditoria_pendiente: auditoriaPendiente };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  static async getAuditoriasCierre(): Promise<any[]> {
    const [rows] = await pool.execute<any[]>(
      `SELECT v.id_vinculacion, v.id_solicitud, v.id_prestador, v.valor_acordado, v.comision_aplicada,
              v.tasa_porcentaje, v.estado_vinculacion, v.fecha_vinculacion,
              v.observacion_prestador, v.evidencia_cierre_url, v.fecha_cierre_prestador,
              v.auditoria_pendiente, v.fecha_resolucion_auditoria,
              s.tipo_servicio, s.descripcion AS solicitud_descripcion, s.macrodistrito,
              p.especialidad AS prestador_especialidad, p.saldo AS prestador_saldo,
              up.id_usuario AS prestador_id_usuario, up.nombres AS prestador_nombres, up.apellidos AS prestador_apellidos,
              up.email AS prestador_email, up.telefono AS prestador_telefono,
              uc.id_usuario AS cliente_id_usuario, uc.nombres AS cliente_nombres, uc.apellidos AS cliente_apellidos,
              uc.email AS cliente_email, uc.telefono AS cliente_telefono, uc.estado_activo AS cliente_estado_activo,
              EXISTS(
                SELECT 1 FROM transacciones t
                WHERE t.id_vinculacion = v.id_vinculacion AND t.tipo_transaccion = 'DEVOLUCION_COMISION'
              ) AS comision_reembolsada
       FROM vinculaciones v
       INNER JOIN solicitudes s ON v.id_solicitud = s.id_solicitud
       INNER JOIN prestadores p ON v.id_prestador = p.id_prestador
       INNER JOIN usuarios up ON p.id_usuario = up.id_usuario
       INNER JOIN usuarios uc ON s.id_cliente = uc.id_usuario
       WHERE v.auditoria_pendiente = 1 OR v.fecha_resolucion_auditoria IS NOT NULL
       ORDER BY v.auditoria_pendiente DESC, v.fecha_cierre_prestador DESC`
    );
    return rows;
  }

  static async reembolsarComision(id_vinculacion: number): Promise<{ nuevo_saldo: number; monto_reembolsado: number }> {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [vincRows] = await connection.execute<any[]>(
        `SELECT id_vinculacion, id_prestador, comision_aplicada, estado_vinculacion, auditoria_pendiente
         FROM vinculaciones WHERE id_vinculacion = ? FOR UPDATE`,
        [id_vinculacion]
      );

      if (vincRows.length === 0) {
        const err: any = new Error('Vinculación no encontrada.');
        err.statusCode = 404;
        throw err;
      }

      const vinculacion = vincRows[0];
      if (vinculacion.estado_vinculacion !== 'CANCELADA') {
        const err: any = new Error('Solo se puede reembolsar una vinculación cancelada.');
        err.statusCode = 400;
        throw err;
      }

      const [existingRefund] = await connection.execute<any[]>(
        `SELECT id_transaccion FROM transacciones
         WHERE id_vinculacion = ? AND tipo_transaccion = 'DEVOLUCION_COMISION' FOR UPDATE`,
        [id_vinculacion]
      );

      if (existingRefund.length > 0 || Number(vinculacion.auditoria_pendiente) === 0) {
        const err: any = new Error('La comisión de esta vinculación ya fue reembolsada o la auditoría ya fue resuelta.');
        err.statusCode = 409;
        throw err;
      }

      const [prestadorRows] = await connection.execute<any[]>(
        `SELECT saldo FROM prestadores WHERE id_prestador = ? FOR UPDATE`,
        [vinculacion.id_prestador]
      );

      if (prestadorRows.length === 0) {
        const err: any = new Error('Prestador no encontrado.');
        err.statusCode = 404;
        throw err;
      }

      const saldo_anterior = parseFloat(prestadorRows[0].saldo);
      const monto_reembolsado = parseFloat(vinculacion.comision_aplicada);
      const saldo_posterior = parseFloat((saldo_anterior + monto_reembolsado).toFixed(2));

      await connection.execute(
        `UPDATE prestadores SET saldo = ? WHERE id_prestador = ?`,
        [saldo_posterior, vinculacion.id_prestador]
      );

      await TransaccionModel.createWithTransaction({
        id_vinculacion,
        id_prestador: vinculacion.id_prestador,
        tipo_transaccion: 'DEVOLUCION_COMISION',
        monto: monto_reembolsado,
        saldo_anterior,
        saldo_posterior
      }, connection);

      await connection.execute(
        `UPDATE vinculaciones
         SET auditoria_pendiente = 0,
             fecha_resolucion_auditoria = NOW()
         WHERE id_vinculacion = ?`,
        [id_vinculacion]
      );

      await connection.commit();
      return { nuevo_saldo: saldo_posterior, monto_reembolsado };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  static async resolverAuditoriaSinReembolso(id_vinculacion: number): Promise<{ id_vinculacion: number }> {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const [vincRows] = await connection.execute<any[]>(
        `SELECT id_vinculacion, estado_vinculacion, auditoria_pendiente, fecha_resolucion_auditoria
         FROM vinculaciones WHERE id_vinculacion = ? FOR UPDATE`,
        [id_vinculacion]
      );

      if (vincRows.length === 0) {
        const err: any = new Error('Vinculación no encontrada.');
        err.statusCode = 404;
        throw err;
      }

      const vinculacion = vincRows[0];
      if (vinculacion.estado_vinculacion !== 'CANCELADA') {
        const err: any = new Error('Solo se puede resolver la auditoría de una vinculación cancelada.');
        err.statusCode = 400;
        throw err;
      }

      const [existingRefund] = await connection.execute<any[]>(
        `SELECT id_transaccion FROM transacciones
         WHERE id_vinculacion = ? AND tipo_transaccion = 'DEVOLUCION_COMISION' FOR UPDATE`,
        [id_vinculacion]
      );

      if (
        existingRefund.length > 0 ||
        Number(vinculacion.auditoria_pendiente) === 0 ||
        vinculacion.fecha_resolucion_auditoria !== null
      ) {
        const err: any = new Error('La auditoría de esta vinculación ya fue resuelta.');
        err.statusCode = 409;
        throw err;
      }

      await connection.execute(
        `UPDATE vinculaciones
         SET auditoria_pendiente = 0,
             fecha_resolucion_auditoria = NOW()
         WHERE id_vinculacion = ?`,
        [id_vinculacion]
      );

      await connection.commit();
      return { id_vinculacion };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
}
