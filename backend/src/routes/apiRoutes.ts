import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { CredencialController } from '../controllers/credencialController';
import { SolicitudController } from '../controllers/solicitudController';
import { OfertaController } from '../controllers/ofertaController';
import { VinculacionController } from '../controllers/vinculacionController';
import { authenticateToken, requireRole } from '../middlewares/authMiddleware';

const router = Router();

// Configuración de Multer
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, path.join(__dirname, '../../uploads/'))
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9)
    cb(null, uniqueSuffix + path.extname(file.originalname))
  }
});
const upload = multer({ storage: storage });

const ALLOWED_EVIDENCE_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const evidenceStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, path.join(__dirname, '../../uploads/'));
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'evidencia-' + uniqueSuffix + path.extname(file.originalname).toLowerCase());
  }
});

const uploadEvidencia = multer({
  storage: evidenceStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: function (req, file, cb) {
    if (ALLOWED_EVIDENCE_MIME.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Formato de evidencia no permitido. Solo se aceptan imágenes (JPG, PNG, WEBP) o archivos PDF.'));
    }
  }
});

const handleEvidenciaUpload = (req: any, res: any, next: any) => {
  uploadEvidencia.array('evidencia', 3)(req, res, (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Cada archivo de evidencia no puede superar el límite máximo de 10 MB.' });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({ error: 'Puedes adjuntar un máximo de 3 archivos de evidencia.' });
      }
      return res.status(400).json({ error: err.message || 'Error al procesar los archivos de evidencia.' });
    }
    next();
  });
};

// Endpoints de Credenciales
router.post('/prestador/credenciales', authenticateToken, requireRole(['PRESTADOR_TECNICO']), upload.single('documento'), CredencialController.upload);
router.get('/admin/credenciales/pendientes', authenticateToken, requireRole(['ADMINISTRADOR']), CredencialController.getPendientes);
router.put('/admin/credenciales/:id/validar', authenticateToken, requireRole(['ADMINISTRADOR']), CredencialController.validar);

// Endpoints de Cliente y Prestador
router.post('/solicitudes', authenticateToken, requireRole(['CLIENTE']), SolicitudController.create);
router.get('/solicitudes/me', authenticateToken, requireRole(['CLIENTE']), SolicitudController.getMisSolicitudes);
router.get('/solicitudes/feed', authenticateToken, requireRole(['PRESTADOR_TECNICO']), SolicitudController.getFeed);

router.post('/ofertas', authenticateToken, requireRole(['PRESTADOR_TECNICO']), OfertaController.create);
router.get('/ofertas/me', authenticateToken, requireRole(['PRESTADOR_TECNICO']), OfertaController.getMisCotizaciones);
router.put('/ofertas/:id/contraoferta', authenticateToken, requireRole(['CLIENTE']), OfertaController.contraofertar);
router.put('/ofertas/:id/recotizar', authenticateToken, requireRole(['PRESTADOR_TECNICO']), OfertaController.recotizar);
router.get('/ofertas/:id', authenticateToken, OfertaController.getOfertasBySolicitud); // Puede verlo el cliente

router.post('/vinculaciones/aceptar', authenticateToken, requireRole(['CLIENTE', 'PRESTADOR_TECNICO']), VinculacionController.aceptarOferta);
router.post('/vinculaciones/:id/cerrar', authenticateToken, requireRole(['PRESTADOR_TECNICO']), handleEvidenciaUpload, VinculacionController.cerrarVinculacion);
router.post('/calificaciones', authenticateToken, requireRole(['CLIENTE']), VinculacionController.calificar);

import { ConfiguracionController } from '../controllers/configuracionController';

import { PrestadorController } from '../controllers/prestadorController';
import { UserController } from '../controllers/userController';

// Avatar upload
router.post('/users/me/avatar', authenticateToken, upload.single('avatar'), UserController.uploadAvatar);

// Monedero y saldo


router.post('/monedero/recargar', authenticateToken, requireRole(['PRESTADOR_TECNICO']), VinculacionController.recargarSaldo);
router.get('/monedero/saldo', authenticateToken, requireRole(['PRESTADOR_TECNICO']), VinculacionController.obtenerSaldo);
router.get('/prestadores/me', authenticateToken, requireRole(['PRESTADOR_TECNICO']), PrestadorController.getMe);
router.put('/prestadores/me', authenticateToken, requireRole(['PRESTADOR_TECNICO']), PrestadorController.updateMe);
router.get('/prestadores/cercanos', authenticateToken, requireRole(['CLIENTE']), PrestadorController.getCercanos);
router.get('/prestadores/verificados', authenticateToken, requireRole(['CLIENTE', 'ADMINISTRADOR']), PrestadorController.getVerificados);
router.get('/prestadores/:id_prestador', authenticateToken, requireRole(['CLIENTE', 'ADMINISTRADOR']), PrestadorController.getById);
router.get('/prestadores/:id_prestador/resenas', authenticateToken, PrestadorController.getResenas);

// Configuracion Admin
import { AiController } from '../controllers/aiController';
router.post('/ai/intent', authenticateToken, AiController.handleIntent);

import { ReportesController } from '../controllers/reportesController';
import { ArchivoController } from '../controllers/archivoController';
router.get('/admin/reportes', authenticateToken, requireRole(['ADMINISTRADOR']), ReportesController.getDashboardMetrics);
router.get('/admin/vinculaciones/auditoria', authenticateToken, requireRole(['ADMINISTRADOR']), VinculacionController.getAuditoriasCierre);
router.post('/admin/vinculaciones/:id/reembolsar', authenticateToken, requireRole(['ADMINISTRADOR']), VinculacionController.reembolsarComision);
router.post('/admin/vinculaciones/:id/resolver-sin-reembolso', authenticateToken, requireRole(['ADMINISTRADOR']), VinculacionController.resolverSinReembolso);
router.get('/admin/configuracion/comision', authenticateToken, requireRole(['ADMINISTRADOR']), ConfiguracionController.getComision);
router.put('/admin/configuracion/comision', authenticateToken, requireRole(['ADMINISTRADOR']), ConfiguracionController.updateComision);

// Endpoint protegido para servir archivos de uploads (Cédulas y documentos sensibles)
router.get('/archivos/uploads/:filename', authenticateToken, ArchivoController.servirArchivo);

export default router;
