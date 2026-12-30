import pool from '../config/db';
import { RowDataPacket, ResultSetHeader } from 'mysql2';

export interface Prestador {
  id_prestador?: number;
  id_usuario: number;
  tipo_perfil: 'TECNICO' | 'PROFESIONAL';
  especialidad: string;
  descripcion_profesional?: string;
  disponibilidad_horaria?: string;
  zona_cobertura?: string;
  macrodistrito: 'Cala Cala' | 'Centro' | 'Sud' | 'Sacaba' | 'Quillacollo';
  lat_cobertura?: number | null;
  lng_cobertura?: number | null;
  radio_cobertura?: number | null;
  saldo?: number;
  estado_activo?: boolean;
}

export class PrestadorModel {
  static async create(prestador: Prestador): Promise<number> {
    const { id_usuario, tipo_perfil, especialidad, descripcion_profesional, disponibilidad_horaria, zona_cobertura, macrodistrito } = prestador;
    
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO prestadores (id_usuario, tipo_perfil, especialidad, descripcion_profesional, disponibilidad_horaria, zona_cobertura, macrodistrito) 
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id_usuario, tipo_perfil, especialidad, descripcion_profesional || null, disponibilidad_horaria || null, zona_cobertura || null, macrodistrito]
    );
    return result.insertId;
  }

  private static readonly VERIFIED_CI_EXISTS_SQL = `(
    (
      EXISTS(SELECT 1 FROM credenciales c WHERE c.id_usuario = p.id_usuario AND c.estado_validacion = 'APROBADO' AND c.tipo_documento = 'CI_ANVERSO')
      AND EXISTS(SELECT 1 FROM credenciales c WHERE c.id_usuario = p.id_usuario AND c.estado_validacion = 'APROBADO' AND c.tipo_documento = 'CI_REVERSO')
    )
    OR EXISTS(SELECT 1 FROM credenciales c WHERE c.id_usuario = p.id_usuario AND c.estado_validacion = 'APROBADO' AND c.id_credencial <= 24)
  )`;

  static async findByUserId(id_usuario: number): Promise<any | null> {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT p.*, u.estado_activo as usuario_estado_activo,
       ${this.VERIFIED_CI_EXISTS_SQL} as has_approved_credential,
       (SELECT JSON_ARRAYAGG(JSON_OBJECT('id_credencial', c.id_credencial, 'tipo_documento', c.tipo_documento, 'estado_validacion', c.estado_validacion, 'observaciones_admin', c.observaciones_admin, 'documento_url', c.documento_url)) FROM credenciales c WHERE c.id_usuario = p.id_usuario) as credenciales
       FROM prestadores p
       INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
       WHERE p.id_usuario = ?`,
      [id_usuario]
    );
    if (rows.length > 0) {
      return rows[0] as Prestador;
    }
    return null;
  }

  static async findById(id_prestador: number): Promise<Prestador | null> {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT * FROM prestadores WHERE id_prestador = ?`,
      [id_prestador]
    );
    if (rows.length > 0) {
      return rows[0] as Prestador;
    }
    return null;
  }

  static async getSaldo(id_prestador: number): Promise<number> {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT saldo FROM prestadores WHERE id_prestador = ?`,
      [id_prestador]
    );
    if (rows.length > 0) {
      return parseFloat(rows[0].saldo);
    }
    return 0;
  }

  static async updateSaldo(id_prestador: number, nuevo_saldo: number): Promise<void> {
    await pool.execute(
      `UPDATE prestadores SET saldo = ? WHERE id_prestador = ?`,
      [nuevo_saldo, id_prestador]
    );
  }

  static async findFiltered(filtros: { especialidad?: string, macrodistrito?: string }): Promise<any[]> {
    let query = `
      SELECT p.*, u.nombres, u.apellidos, u.foto_url,
             (SELECT COUNT(*) FROM vinculaciones v WHERE v.id_prestador = p.id_prestador) as trabajos_realizados,
             (SELECT AVG(c.puntuacion) FROM calificaciones c 
              INNER JOIN vinculaciones v ON c.id_vinculacion = v.id_vinculacion 
              WHERE v.id_prestador = p.id_prestador) as calificacion_promedio
      FROM prestadores p
      INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
      WHERE u.estado_activo = 1 AND p.estado_activo = 1
    `;
    const params: any[] = [];

    if (filtros.especialidad) {
      query += ` AND p.especialidad LIKE ?`;
      params.push(`%${filtros.especialidad}%`);
    }
    if (filtros.macrodistrito) {
      query += ` AND p.macrodistrito = ?`;
      params.push(filtros.macrodistrito);
    }

    const [rows] = await pool.execute<RowDataPacket[]>(query, params);
    return rows;
  }
  static async getVerificados(): Promise<any[]> {
    const query = `
      SELECT p.id_prestador, p.especialidad, p.descripcion_profesional, p.macrodistrito, 
             p.lat_cobertura, p.lng_cobertura, p.radio_cobertura,
             u.nombres, u.apellidos, u.foto_url, u.telefono,
             (SELECT COUNT(*) FROM vinculaciones v WHERE v.id_prestador = p.id_prestador AND v.estado_vinculacion = 'COMPLETADA') as trabajos_realizados,
             (SELECT AVG(c.puntuacion) FROM calificaciones c 
              INNER JOIN vinculaciones v ON c.id_vinculacion = v.id_vinculacion 
              WHERE v.id_prestador = p.id_prestador AND v.estado_vinculacion = 'COMPLETADA') as calificacion_promedio,
             (SELECT JSON_ARRAYAGG(documento_url) FROM credenciales cr WHERE cr.id_usuario = p.id_usuario AND cr.estado_validacion = 'APROBADO') as documentos
      FROM prestadores p
      INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
      WHERE u.estado_activo = 1 AND p.estado_activo = 1 
        AND ${this.VERIFIED_CI_EXISTS_SQL}
    `;
    const [rows] = await pool.execute<RowDataPacket[]>(query);
    return rows;
  }

  private static getEspecialidadSearchTerms(especialidad: string): string[] {
    const normalized = especialidad
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

    if (!normalized) return [];

    const rootGroups: string[][] = [
      ['plomer', 'gasfiter', 'fontan', 'gasist', 'tuberi', 'fuga'],
      ['electri', 'cablead', 'cortocircuito'],
      ['albanil', 'construc', 'mamposter', 'obra'],
      ['pintor', 'pintura', 'pintar', 'acabad'],
      ['carpint', 'muebl', 'mader'],
      ['cerraj', 'chapa', 'llave'],
      ['multiserv', 'arregl', 'mantenimiento'],
      ['limpiez', 'aseo', 'desinfec'],
      ['sistem', 'soport', 'redes', 'comput', 'informatic', 'software'],
      ['electron', 'arduino', 'plc'],
      ['arquitec', 'interiorism'],
      ['civil', 'estructur'],
      ['jardin', 'paisaj'],
      ['refriger', 'aire acond', 'climatiz'],
      ['mecan', 'automot']
    ];

    for (const group of rootGroups) {
      if (group.some(root => normalized.includes(root))) {
        return group;
      }
    }

    const tokens = normalized
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(t => t.length >= 4 && !['tecnico', 'tecnica', 'servicio', 'servicios', 'general', 'profesional', 'residencial', 'industrial'].includes(t));

    return tokens.length > 0 ? Array.from(new Set([normalized, ...tokens])) : [normalized];
  }

  static async getCercanos(macrodistrito: string, especialidad?: string, lat?: number, lng?: number): Promise<any[]> {
    const hasCoords = lat !== undefined && lng !== undefined && Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0;

    const params: any[] = [];
    const distanceExpr = hasCoords
      ? `(6371000 * ACOS(LEAST(1.0, GREATEST(-1.0,
          COS(RADIANS(?)) * COS(RADIANS(p.lat_cobertura)) * COS(RADIANS(p.lng_cobertura) - RADIANS(?)) +
          SIN(RADIANS(?)) * SIN(RADIANS(p.lat_cobertura))
        ))))`
      : '';

    let innerQuery = `
      SELECT p.id_prestador, p.especialidad, p.descripcion_profesional, p.macrodistrito, 
             p.lat_cobertura, p.lng_cobertura, p.radio_cobertura,
             u.nombres, u.apellidos, u.foto_url, u.telefono,
             (SELECT COUNT(*) FROM vinculaciones v WHERE v.id_prestador = p.id_prestador AND v.estado_vinculacion = 'COMPLETADA') as trabajos_realizados,
             (SELECT AVG(c.puntuacion) FROM calificaciones c 
              INNER JOIN vinculaciones v ON c.id_vinculacion = v.id_vinculacion 
              WHERE v.id_prestador = p.id_prestador AND v.estado_vinculacion = 'COMPLETADA') as calificacion_promedio,
             (SELECT JSON_ARRAYAGG(documento_url) FROM credenciales cr WHERE cr.id_usuario = p.id_usuario AND cr.estado_validacion = 'APROBADO') as documentos,
    `;

    if (hasCoords) {
      innerQuery += `
             CASE
               WHEN p.lat_cobertura IS NOT NULL AND p.lng_cobertura IS NOT NULL AND p.lat_cobertura != 0 AND p.lng_cobertura != 0
               THEN ${distanceExpr}
               ELSE NULL
             END as distancia_metros
      `;
      params.push(lat, lng, lat);
    } else {
      innerQuery += `
             NULL as distancia_metros
      `;
    }

    innerQuery += `
      FROM prestadores p
      INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
      WHERE u.estado_activo = 1 AND p.estado_activo = 1 
        AND ${this.VERIFIED_CI_EXISTS_SQL}
    `;

    if (hasCoords) {
      innerQuery += `
        AND (
          (
            p.lat_cobertura IS NOT NULL AND p.lng_cobertura IS NOT NULL AND p.lat_cobertura != 0 AND p.lng_cobertura != 0
            AND ${distanceExpr} <= COALESCE(NULLIF(p.radio_cobertura, 0), 3000)
          )
          OR (
            (p.lat_cobertura IS NULL OR p.lng_cobertura IS NULL OR p.lat_cobertura = 0 OR p.lng_cobertura = 0)
            AND LOWER(TRIM(COALESCE(p.macrodistrito, ''))) = LOWER(TRIM(?))
          )
        )
      `;
      params.push(lat, lng, lat, macrodistrito);
    } else {
      innerQuery += ` AND LOWER(TRIM(COALESCE(p.macrodistrito, ''))) = LOWER(TRIM(?))`;
      params.push(macrodistrito);
    }

    if (especialidad && especialidad.trim().length > 0) {
      const terms = this.getEspecialidadSearchTerms(especialidad);
      if (terms.length > 0) {
        const likeClauses = terms.map(() => `LOWER(COALESCE(p.especialidad, '')) LIKE ?`).join(' OR ');
        innerQuery += ` AND (${likeClauses})`;
        terms.forEach(t => params.push(`%${t}%`));
      }
    }

    const query = `
      SELECT * FROM (${innerQuery}) AS sugeridos
      ORDER BY COALESCE(distancia_metros, 999999) ASC, COALESCE(calificacion_promedio, 0) DESC, trabajos_realizados DESC, id_prestador DESC
      LIMIT 25
    `;

    const [rows] = await pool.execute<RowDataPacket[]>(query, params);
    return rows;
  }

  static async findPublicById(id_prestador: number): Promise<any | null> {
    const query = `
      SELECT p.id_prestador, p.especialidad, p.descripcion_profesional, p.macrodistrito, 
             p.disponibilidad_horaria, p.zona_cobertura, p.lat_cobertura, p.lng_cobertura, p.radio_cobertura,
             u.nombres, u.apellidos, u.foto_url, u.telefono, u.rol,
             (SELECT COUNT(*) FROM vinculaciones v WHERE v.id_prestador = p.id_prestador AND v.estado_vinculacion = 'COMPLETADA') as trabajos_realizados,
             (SELECT AVG(c.puntuacion) FROM calificaciones c 
              INNER JOIN vinculaciones v ON c.id_vinculacion = v.id_vinculacion 
              WHERE v.id_prestador = p.id_prestador AND v.estado_vinculacion = 'COMPLETADA') as calificacion_promedio,
             (SELECT JSON_ARRAYAGG(JSON_OBJECT('tipo_documento', cr.tipo_documento, 'documento_url', cr.documento_url)) FROM credenciales cr WHERE cr.id_usuario = p.id_usuario AND cr.estado_validacion = 'APROBADO') as documentos
      FROM prestadores p
      INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
      WHERE p.id_prestador = ? AND u.estado_activo = 1 AND p.estado_activo = 1 
    `;
    const [rows] = await pool.execute<RowDataPacket[]>(query, [id_prestador]);
    if (rows.length > 0) {
      return rows[0];
    }
    return null;
  }

  static async getCompletedPortfolio(id_prestador: number): Promise<any[]> {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT v.id_vinculacion,
              s.tipo_servicio,
              s.descripcion,
              s.macrodistrito,
              COALESCE(v.fecha_cierre_prestador, v.fecha_vinculacion) AS fecha_cierre
       FROM vinculaciones v
       INNER JOIN solicitudes s ON v.id_solicitud = s.id_solicitud
       WHERE v.id_prestador = ? AND v.estado_vinculacion = 'COMPLETADA'
       ORDER BY COALESCE(v.fecha_cierre_prestador, v.fecha_vinculacion) DESC
       LIMIT 3`,
      [id_prestador]
    );
    return rows;
  }

  static async updateProfile(id_prestador: number, data: Partial<Prestador>): Promise<void> {
    const updates = [];
    const values = [];

    if (data.especialidad !== undefined) { updates.push('especialidad = ?'); values.push(data.especialidad); }
    if (data.macrodistrito !== undefined) { updates.push('macrodistrito = ?'); values.push(data.macrodistrito); }
    if (data.descripcion_profesional !== undefined) { updates.push('descripcion_profesional = ?'); values.push(data.descripcion_profesional); }
    if (data.disponibilidad_horaria !== undefined) { updates.push('disponibilidad_horaria = ?'); values.push(data.disponibilidad_horaria); }
    if (data.zona_cobertura !== undefined) { updates.push('zona_cobertura = ?'); values.push(data.zona_cobertura); }
    if (data.lat_cobertura !== undefined) { updates.push('lat_cobertura = ?'); values.push(data.lat_cobertura); }
    if (data.lng_cobertura !== undefined) { updates.push('lng_cobertura = ?'); values.push(data.lng_cobertura); }
    if (data.radio_cobertura !== undefined) { updates.push('radio_cobertura = ?'); values.push(data.radio_cobertura); }

    if (updates.length > 0) {
      values.push(id_prestador);
      await pool.execute(
        `UPDATE prestadores SET ${updates.join(', ')} WHERE id_prestador = ?`,
        values
      );
    }
  }
}
