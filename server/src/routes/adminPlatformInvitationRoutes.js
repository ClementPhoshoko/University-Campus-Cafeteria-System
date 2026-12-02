import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import {
  createPlatformInvitation,
  listPlatformInvitations,
  revokePlatformInvitation,
} from '../controllers/platformInvitationController.js';

const router = Router();
router.use('/admin/platform-invitations', authenticate, requireRole('admin'));
const mutations = rateLimit({ windowMs: 60 * 1000, max: 20, keyPrefix: 'platform-invitation:' });

router.get('/admin/platform-invitations', listPlatformInvitations);
router.post('/admin/platform-invitations', mutations, createPlatformInvitation);
router.delete('/admin/platform-invitations/:invitationId', mutations, revokePlatformInvitation);

export default router;
