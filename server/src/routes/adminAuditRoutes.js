import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/auth.js';
import { listAuditLogs, listAuditorAuditLogs } from '../controllers/auditController.js';

const router = Router();
router.use('/admin', authenticate, requireRole('admin'));
router.get('/admin/audit-logs', listAuditLogs);
router.get('/auditor/audit-logs', authenticate, requireRole('auditor'), listAuditorAuditLogs);

export default router;
