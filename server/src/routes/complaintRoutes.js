import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import {
  createComplaint,
  getMyComplaint,
  listComplaintCategories,
  listMyComplaints,
  replyToMyComplaint,
} from '../controllers/complaintController.js';

const router = Router();
router.use('/complaints', authenticate);
router.get('/complaint-categories', authenticate, listComplaintCategories);

router.get('/complaints', listMyComplaints);
router.post('/complaints', createComplaint);
router.get('/complaints/:caseId', getMyComplaint);
router.post('/complaints/:caseId/replies', replyToMyComplaint);

export default router;
