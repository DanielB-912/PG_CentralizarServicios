import { Request, Response } from 'express';
import { SolicitudModel } from '../models/SolicitudModel';
import { PrestadorModel } from '../models/PrestadorModel';
import { isEspecialidadMatch } from '../utils/especialidadMatch';

export class SolicitudController {
  static async create(req: Request, res: Response) {
    try {
      const { id_usuario } = (req as any).user;
      const { tipo_servicio, descripcion, presupuesto, ubicacion_lat, ubicacion_lng, macrodistrito } = req.body;

      const id = await SolicitudModel.create({
        id_cliente: id_usuario,
        tipo_servicio,
        descripcion,
        presupuesto,
        ubicacion_lat,
        ubicacion_lng,
        macrodistrito
      });

      res.status(201).json({ message: 'Solicitud creada', id_solicitud: id });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  static async getFeed(req: Request, res: Response) {
    try {
      const { id_usuario } = (req as any).user;
      const { macrodistrito } = req.query;

      const prestador = await PrestadorModel.findByUserId(id_usuario);
      if (!prestador || Number(prestador.has_approved_credential || 0) !== 1) {
        return res.json([]);
      }

      const feed = await SolicitudModel.findFeed(macrodistrito as string);
      const filteredFeed = feed.filter((sol: any) =>
        isEspecialidadMatch(sol.tipo_servicio, prestador.especialidad)
      );
      res.json(filteredFeed);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  static async getMisSolicitudes(req: Request, res: Response) {
    try {
      const { id_usuario } = (req as any).user;
      const misSolicitudes = await SolicitudModel.findByClient(id_usuario);
      res.json(misSolicitudes);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
}
