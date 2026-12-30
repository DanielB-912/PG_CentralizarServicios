import fs from 'fs';
import path from 'path';
import pool from './db';
import { RowDataPacket } from 'mysql2';

export const ensureDatabaseSchema = async () => {
  let connection;
  try {
    console.log('[AutoMigrate] Verificando esquema de la base de datos...');
    connection = await pool.getConnection();

    // Check if the 'usuarios' table exists quickly
    const [rows] = await connection.query<RowDataPacket[]>("SHOW TABLES LIKE 'usuarios'");

    if (rows.length > 0) {
      console.log('[AutoMigrate] Esquema detectado. Verificando actualizaciones...');
      
      // Auto-migración no destructiva de columnas opcionales de geocobertura
      const [cols] = await connection.query<RowDataPacket[]>("SHOW COLUMNS FROM prestadores LIKE 'lat_cobertura'");
      if (cols.length === 0) {
        console.log('[AutoMigrate] Añadiendo columnas de cobertura geográfica a la tabla prestadores...');
        await connection.query(`ALTER TABLE prestadores 
          ADD COLUMN lat_cobertura DECIMAL(10, 6) NULL,
          ADD COLUMN lng_cobertura DECIMAL(10, 6) NULL,
          ADD COLUMN radio_cobertura INT NULL DEFAULT 3000
        `);
        console.log('[AutoMigrate] Columnas añadidas exitosamente.');
      } else {
        console.log('[AutoMigrate] Columnas de cobertura ya existen. No se requiere migración.');
      }

      // Check estado_oferta column in ofertas table to ensure NO_SELECCIONADA is supported
      const [ofertaCols] = await connection.query<RowDataPacket[]>("SHOW COLUMNS FROM ofertas LIKE 'estado_oferta'");
      if (ofertaCols.length > 0) {
        const colType = String(ofertaCols[0].Type || '');
        if (!colType.includes('NO_SELECCIONADA')) {
          console.log('[AutoMigrate] Actualizando enum de estado_oferta en ofertas para incluir NO_SELECCIONADA y PENDIENTE...');
          await connection.query(`ALTER TABLE ofertas 
            MODIFY COLUMN estado_oferta ENUM('ENVIADA', 'RECHAZADA', 'ACEPTADA', 'CONTRAOFERTADA', 'NO_SELECCIONADA', 'PENDIENTE') DEFAULT 'ENVIADA'
          `);
          console.log('[AutoMigrate] Enum estado_oferta actualizado exitosamente.');
        }
      }

      // Bloque 2: Columnas de cierre y auditoría en vinculaciones
      const [vincCols] = await connection.query<RowDataPacket[]>("SHOW COLUMNS FROM vinculaciones LIKE 'observacion_prestador'");
      if (vincCols.length === 0) {
        console.log('[AutoMigrate] Añadiendo columnas de cierre y auditoría a vinculaciones...');
        await connection.query(`ALTER TABLE vinculaciones
          ADD COLUMN observacion_prestador TEXT NULL,
          ADD COLUMN evidencia_cierre_url VARCHAR(255) NULL,
          ADD COLUMN fecha_cierre_prestador TIMESTAMP NULL,
          ADD COLUMN auditoria_pendiente TINYINT(1) NOT NULL DEFAULT 0,
          ADD COLUMN fecha_resolucion_auditoria TIMESTAMP NULL
        `);
        console.log('[AutoMigrate] Columnas de cierre añadidas a vinculaciones.');
      }

      // Bloque 2: Ampliar tipo_transaccion en transacciones para incluir DEVOLUCION_COMISION
      const [txCols] = await connection.query<RowDataPacket[]>("SHOW COLUMNS FROM transacciones LIKE 'tipo_transaccion'");
      if (txCols.length > 0) {
        const txType = String(txCols[0].Type || '');
        if (!txType.includes('DEVOLUCION_COMISION')) {
          console.log('[AutoMigrate] Actualizando enum tipo_transaccion en transacciones para incluir DEVOLUCION_COMISION...');
          await connection.query(`ALTER TABLE transacciones
            MODIFY COLUMN tipo_transaccion ENUM('DEBITO_COMISION', 'RECARGA_SALDO', 'DEVOLUCION_COMISION') NOT NULL
          `);
          console.log('[AutoMigrate] Enum tipo_transaccion actualizado exitosamente.');
        }
      }

      return;
    }

    console.log('[AutoMigrate] Base de datos vacía detectada. Aplicando init.sql...');
    
    const initSqlPath = path.join(__dirname, '..', '..', '..', 'database', 'init.sql');
    if (!fs.existsSync(initSqlPath)) {
      console.warn(`[AutoMigrate] Archivo init.sql no encontrado en: ${initSqlPath}. Omitiendo migración.`);
      return;
    }

    const sqlContent = fs.readFileSync(initSqlPath, 'utf8');
    
    // Execute the entire init.sql file.
    await connection.query(sqlContent);
    
    console.log('[AutoMigrate] Migración completada exitosamente.');
  } catch (error) {
    console.error('[AutoMigrate] Advertencia durante la verificación de esquema:', error);
    // We don't re-throw the error so the server continues to start
  } finally {
    if (connection) {
      connection.release();
    }
  }
};
