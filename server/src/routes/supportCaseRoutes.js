import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/auth.js';
import {
  addSupportCaseEvent,
  claimSupportCase,
  getSupportCase,
  listSupportCases,
  updateSupportCaseStatus,
} from '../controllers/complaintController.js';

const router = Router();
router.use('/support/cases', authenticate, requireRole('support'));

router.get('/support/cases', listSupportCases);
router.get('/support/cases/:caseId', getSupportCase);
router.post('/support/cases/:caseId/claim', claimSupportCase);
router.post('/support/cases/:caseId/events', addSupportCaseEvent);
router.patch('/support/cases/:caseId/status', updateSupportCaseStatus);

export default router;
