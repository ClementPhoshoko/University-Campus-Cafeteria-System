import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/auth.js';
import { exportAdminAuditLogs, listAuditLogs, listAuditorAuditLogs } from '../controllers/auditController.js';
import { exportAuditorOperationalReport, getAuditorOperationalReport } from '../controllers/auditorReportsController.js';

const router = Router();
router.use('/admin', authenticate, requireRole('admin'));
router.get('/admin/audit-logs/export', exportAdminAuditLogs);
router.get('/admin/audit-logs', listAuditLogs);
router.get('/auditor/audit-logs', authenticate, requireRole('auditor'), listAuditorAuditLogs);
router.get('/auditor/operational-reports', authenticate, requireRole('auditor'), getAuditorOperationalReport);
router.get('/auditor/operational-reports/export', authenticate, requireRole('auditor'), exportAuditorOperationalReport);

export default router;
