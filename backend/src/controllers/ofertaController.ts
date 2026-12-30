import { Request, Response } from 'express';
import { OfertaModel } from '../models/OfertaModel';
import { PrestadorModel } from '../models/PrestadorModel';
import { SolicitudModel } from '../models/SolicitudModel';
import { isEspecialidadMatch } from '../utils/especialidadMatch';

export class OfertaController {
  static async create(req: Request, res: Response) {
    try {
      const { id_usuario } = (req as any).user;
      const { id_solicitud, monto_ofertado, mensaje_propuesta } = req.body;

      if (!monto_ofertado || isNaN(monto_ofertado) || Number(monto_ofertado) <= 0) {
        return res.status(400).json({ error: "El monto ofertado debe ser un valor numérico válido mayor a 0 Bs." });
      }

      const prestador = await PrestadorModel.findByUserId(id_usuario);
      if (!prestador) {
        return res.status(403).json({ error: 'Solo los prestadores pueden hacer ofertas.' });
      }

      if (Number(prestador.has_approved_credential || 0) !== 1) {
        return res.status(403).json({
          error: 'Tu Cédula de Identidad (CI) debe estar verificada y aprobada por la administración para poder enviar cotizaciones.'
        });
      }

      const saldoActual = Number(prestador.saldo ?? 0);
      if (saldoActual <= -50) {
        return res.status(403).json({ 
          error: "Límite operativo alcanzado (Bs. -50.00). Debe recargar su monedero hasta tener saldo positivo (> 0) para enviar nuevas ofertas." 
        });
      }

      const solicitud = await SolicitudModel.findById(Number(id_solicitud));
      if (!solicitud) {
        return res.status(404).json({ error: 'Solicitud no encontrada.' });
      }
      if (solicitud.estado_solicitud !== 'PENDIENTE' && solicitud.estado_solicitud !== 'OFERTADA') {
        return res.status(400).json({ error: 'Esta solicitud ya no se encuentra disponible para cotizar.' });
      }
      if (!isEspecialidadMatch(solicitud.tipo_servicio, prestador.especialidad)) {
        return res.status(403).json({
          error: `Solo puedes cotizar solicitudes correspondientes a tu especialidad (${prestador.especialidad}).`
        });
      }

      const id = await OfertaModel.create({
        id_solicitud,
        id_prestador: prestador.id_prestador!,
        monto_ofertado: Number(monto_ofertado),
        mensaje_propuesta
      });

      res.status(201).json({ message: 'Oferta enviada', id_oferta: id });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  static async getOfertasBySolicitud(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const ofertas = await OfertaModel.findBySolicitud(parseInt(id));
      res.json(ofertas);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  static async contraofertar(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { monto_ofertado, mensaje_propuesta } = req.body;
      
      if (!monto_ofertado || isNaN(monto_ofertado) || Number(monto_ofertado) <= 0) {
        return res.status(400).json({ error: "El monto ofertado debe ser un valor numérico válido mayor a 0 Bs." });
      }

      await OfertaModel.updateContraoferta(parseInt(id), Number(monto_ofertado), mensaje_propuesta);
      res.json({ message: 'Contraoferta enviada correctamente' });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  static async recotizar(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { id_usuario } = (req as any).user;
      const { monto_ofertado, mensaje_propuesta } = req.body;
      
      if (!monto_ofertado || isNaN(monto_ofertado) || Number(monto_ofertado) <= 0) {
        return res.status(400).json({ error: "El monto ofertado debe ser un valor numérico válido mayor a 0 Bs." });
      }

      const prestador = await PrestadorModel.findByUserId(id_usuario);
      if (!prestador || Number(prestador.has_approved_credential || 0) !== 1) {
        return res.status(403).json({
          error: 'Tu Cédula de Identidad (CI) debe estar verificada y aprobada por la administración para poder re-cotizar.'
        });
      }
      if (Number(prestador.saldo ?? 0) <= -50) {
        return res.status(403).json({ 
          error: "Límite operativo alcanzado (Bs. -50.00). Debe recargar su monedero hasta tener saldo positivo (> 0) para enviar nuevas ofertas." 
        });
      }

      const pool = require('../config/db').default;
      await pool.execute(
        `UPDATE ofertas SET monto_ofertado = ?, mensaje_propuesta = ?, estado_oferta = 'ENVIADA' WHERE id_oferta = ?`,
        [Number(monto_ofertado), mensaje_propuesta || null, parseInt(id)]
      );
      res.json({ message: 'Recotización enviada correctamente' });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  static async getMisCotizaciones(req: Request, res: Response) {
    try {
      const { id_usuario } = (req as any).user;
      const prestador = await PrestadorModel.findByUserId(id_usuario);
      if (!prestador) {
        return res.status(403).json({ error: 'No autorizado' });
      }

      const ofertas = await OfertaModel.findByPrestador(prestador.id_prestador!);
      res.json(ofertas);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
}
