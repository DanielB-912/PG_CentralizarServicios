-- Migración Bloque 2: Cierre de vinculaciones, evidencia de respaldo y auditoría administrativa
-- Mantiene intactos los 3 estados base de vinculaciones ('ACTIVA', 'COMPLETADA', 'CANCELADA')

SET @db_name = DATABASE();

-- 1. Agregar columnas de cierre y auditoría a `vinculaciones` si no existen
SET @col_obs = (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'vinculaciones' AND COLUMN_NAME = 'observacion_prestador'
);
SET @sql_obs = IF(@col_obs = 0, 'ALTER TABLE vinculaciones ADD COLUMN observacion_prestador TEXT NULL', 'SELECT 1');
PREPARE stmt_obs FROM @sql_obs; EXECUTE stmt_obs; DEALLOCATE PREPARE stmt_obs;

SET @col_ev = (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'vinculaciones' AND COLUMN_NAME = 'evidencia_cierre_url'
);
SET @sql_ev = IF(@col_ev = 0, 'ALTER TABLE vinculaciones ADD COLUMN evidencia_cierre_url VARCHAR(255) NULL', 'SELECT 1');
PREPARE stmt_ev FROM @sql_ev; EXECUTE stmt_ev; DEALLOCATE PREPARE stmt_ev;

SET @col_fc = (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'vinculaciones' AND COLUMN_NAME = 'fecha_cierre_prestador'
);
SET @sql_fc = IF(@col_fc = 0, 'ALTER TABLE vinculaciones ADD COLUMN fecha_cierre_prestador TIMESTAMP NULL', 'SELECT 1');
PREPARE stmt_fc FROM @sql_fc; EXECUTE stmt_fc; DEALLOCATE PREPARE stmt_fc;

SET @col_ap = (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'vinculaciones' AND COLUMN_NAME = 'auditoria_pendiente'
);
SET @sql_ap = IF(@col_ap = 0, 'ALTER TABLE vinculaciones ADD COLUMN auditoria_pendiente TINYINT(1) NOT NULL DEFAULT 0', 'SELECT 1');
PREPARE stmt_ap FROM @sql_ap; EXECUTE stmt_ap; DEALLOCATE PREPARE stmt_ap;

SET @col_fa = (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'vinculaciones' AND COLUMN_NAME = 'fecha_resolucion_auditoria'
);
SET @sql_fa = IF(@col_fa = 0, 'ALTER TABLE vinculaciones ADD COLUMN fecha_resolucion_auditoria TIMESTAMP NULL', 'SELECT 1');
PREPARE stmt_fa FROM @sql_fa; EXECUTE stmt_fa; DEALLOCATE PREPARE stmt_fa;

-- 2. Ampliar ENUM de transacciones.tipo_transaccion para incluir DEVOLUCION_COMISION
ALTER TABLE transacciones
  MODIFY COLUMN tipo_transaccion ENUM('DEBITO_COMISION', 'RECARGA_SALDO', 'DEVOLUCION_COMISION') NOT NULL;
