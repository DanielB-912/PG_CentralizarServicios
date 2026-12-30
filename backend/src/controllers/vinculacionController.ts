import { Request, Response } from 'express';
import fs from 'fs';
import { VinculacionService } from '../services/vinculacionService';
import { CalificacionModel } from '../models/CalificacionModel';
import { PrestadorModel } from '../models/PrestadorModel';
import { VinculacionModel } from '../models/VinculacionModel';

export class VinculacionController {
  static async aceptarOferta(req: Request, res: Response) {
    try {
      const { id_solicitud, id_prestador, monto_ofertado, id_oferta } = req.body;
      const result = await VinculacionService.aceptarOferta(
        Number(id_solicitud), 
        Number(id_prestador), 
        Number(monto_ofertado),
        id_oferta ? Number(id_oferta) : undefined
      );
      res.json({ 
        success: true, 
        message: 'Vinculación exitosa', 
        id_vinculacion: result.id_vinculacion,
        telefono_prestador: result.telefono_prestador, 
        cliente_telefono: result.cliente_telefono,
        cliente_nombres: result.cliente_nombres,
        cliente_apellidos: result.cliente_apellidos,
        latitud: result.latitud,
        longitud: result.longitud,
        direccion: result.direccion,
        nuevo_saldo: result.nuevo_saldo,
        saldo: result.nuevo_saldo,
        comision_aplicada: result.comision_aplicada
      });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }

  static async recargarSaldo(req: Request, res: Response) {
    try {
      const { id_usuario } = (req as any).user;
      const { monto } = req.body;
      if (!monto || isNaN(Number(monto)) || Number(monto) <= 0) {
        return res.status(400).json({ error: 'Monto inválido para recarga.' });
      }
      
      const prestador = await PrestadorModel.findByUserId(id_usuario);
      if (!prestador) {
        return res.status(403).json({ error: 'Prestador no encontrado.' });
      }

      const result = await VinculacionService.recargarSaldo(prestador.id_prestador!, Number(monto));
      res.json({ message: 'Saldo recargado exitosamente.', nuevo_saldo: result.saldo_posterior, saldo: result.saldo_posterior });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  }

  static async calificar(req: Request, res: Response) {
    try {
      const { id_vinculacion, puntuacion, comentario } = req.body;
      const vinculacion = await VinculacionModel.findById(Number(id_vinculacion));
      if (!vinculacion) {
        return res.status(404).json({ error: 'Vinculación no encontrada.' });
      }
      if (vinculacion.estado_vinculacion !== 'COMPLETADA') {
        return res.status(400).json({ error: 'Solo se puede calificar un servicio completado.' });
      }
      const id = await CalificacionModel.create({
        id_vinculacion,
        puntuacion,
        comentario
      });
      res.status(201).json({ message: 'Calificación registrada', id_calificacion: id });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  static async cerrarVinculacion(req: Request, res: Response) {
    const uploadedFiles: Express.Multer.File[] = Array.isArray(req.files)
      ? (req.files as Express.Multer.File[])
      : req.file
        ? [req.file]
        : [];

    const cleanupUploadedFiles = () => {
      for (const file of uploadedFiles) {
        if (file?.path && fs.existsSync(file.path)) {
          try { fs.unlinkSync(file.path); } catch {}
        }
      }
    };

    try {
      const id_vinculacion = parseInt(req.params.id, 10);
      if (Number.isNaN(id_vinculacion)) {
        cleanupUploadedFiles();
        return res.status(400).json({ error: 'Identificador de vinculación inválido.' });
      }
      const { id_usuario } = (req as any).user;
      const completadoRaw = req.body.completado;
      if (completadoRaw === undefined || completadoRaw === null || completadoRaw === '') {
        cleanupUploadedFiles();
        return res.status(400).json({ error: 'Debes indicar si el trabajo fue completado o no.' });
      }
      const completado = completadoRaw === true || completadoRaw === 'true' || completadoRaw === '1';
      const observacion_prestador = req.body.observacion_prestador ? String(req.body.observacion_prestador) : '';
      const evidenciaUrls = uploadedFiles.map(f => `/uploads/${f.filename}`);
      const evidencia_cierre_url = evidenciaUrls.length > 0 ? JSON.stringify(evidenciaUrls) : null;

      const result = await VinculacionService.cerrarVinculacion(
        id_vinculacion,
        id_usuario,
        completado,
        observacion_prestador,
        evidencia_cierre_url
      );

      res.json({
        message: completado
          ? 'Servicio marcado como completado exitosamente.'
          : 'Cierre reportado. El caso fue enviado a Auditoría Administrativa.',
        ...result
      });
    } catch (error: any) {
      cleanupUploadedFiles();
      res.status(error.statusCode || 400).json({ error: error.message });
    }
  }

  static async getAuditoriasCierre(req: Request, res: Response) {
    try {
      const auditorias = await VinculacionService.getAuditoriasCierre();
      res.json(auditorias);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  static async reembolsarComision(req: Request, res: Response) {
    try {
      const id_vinculacion = parseInt(req.params.id, 10);
      if (Number.isNaN(id_vinculacion)) {
        return res.status(400).json({ error: 'Identificador de vinculación inválido.' });
      }
      const result = await VinculacionService.reembolsarComision(id_vinculacion);
      res.json({
        message: `Comisión de Bs. ${result.monto_reembolsado.toFixed(2)} reembolsada al prestador.`,
        ...result
      });
    } catch (error: any) {
      res.status(error.statusCode || 400).json({ error: error.message });
    }
  }

  static async resolverSinReembolso(req: Request, res: Response) {
    try {
      const id_vinculacion = parseInt(req.params.id, 10);
      if (Number.isNaN(id_vinculacion)) {
        return res.status(400).json({ error: 'Identificador de vinculación inválido.' });
      }
      const result = await VinculacionService.resolverAuditoriaSinReembolso(id_vinculacion);
      res.json({
        message: 'Auditoría resuelta sin reembolso de comisión.',
        ...result
      });
    } catch (error: any) {
      res.status(error.statusCode || 400).json({ error: error.message });
    }
  }

  static async obtenerSaldo(req: Request, res: Response) {
    try {
      const { id_usuario } = (req as any).user;
      const prestador = await PrestadorModel.findByUserId(id_usuario);
      if (!prestador) return res.status(404).json({ error: 'No es prestador' });
      const saldo = await PrestadorModel.getSaldo(prestador.id_prestador!);
      res.json({ saldo });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
}
