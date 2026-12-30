import { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import pool from '../config/db';
import { RowDataPacket } from 'mysql2';

export class ArchivoController {
  static async servirArchivo(req: Request, res: Response) {
    try {
      const filename = path.basename(req.params.filename);
      const uploadsDir = path.resolve(__dirname, '../../uploads');
      const filePath = path.join(uploadsDir, filename);

      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Archivo no encontrado' });
      }

      // Consultar en la base de datos si el archivo corresponde a una credencial / cédula de identidad
      const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT tipo_documento, id_usuario FROM credenciales 
         WHERE documento_url LIKE ? OR documento_url LIKE ?`,
        [`%${filename}`, `%/${filename}`]
      );

      const isSensitiveDoc = rows.some(r => 
        r.tipo_documento === 'CI_ANVERSO' || 
        r.tipo_documento === 'CI_REVERSO' || 
        /carnet|ci|cedula|identidad/i.test(r.tipo_documento)
      );

      // Consultar también si corresponde a evidencia de cierre de vinculación
      const [vincRows] = await pool.execute<RowDataPacket[]>(
        `SELECT id_vinculacion FROM vinculaciones 
         WHERE evidencia_cierre_url LIKE ? OR evidencia_cierre_url LIKE ?`,
        [`%${filename}`, `%/${filename}`]
      );
      const isEvidenciaCierre = vincRows.length > 0 || filename.startsWith('evidencia-');

      if (isSensitiveDoc || isEvidenciaCierre) {
        const user = (req as any).user;
        if (!user) {
          return res.status(401).json({ error: 'Acceso denegado. Se requiere autenticación.' });
        }
        if (user.rol !== 'ADMINISTRADOR') {
          return res.status(403).json({ error: 'Acceso denegado. Solo administradores pueden visualizar este documento.' });
        }
      }

      return res.sendFile(filePath);
    } catch (error: any) {
      console.error('Error al servir archivo:', error);
      return res.status(500).json({ error: 'Error interno del servidor al procesar el archivo' });
    }
  }
}

