import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { rateLimit } from '../middleware/rateLimit.js';
import {
  acceptPlatformInvitation,
  getPublicPlatformInvitation,
  registerAndAcceptPlatformInvitation,
} from '../controllers/platformInvitationController.js';

const router = Router();

router.get('/platform-invitations/:token', getPublicPlatformInvitation);
router.post('/platform-invitations/:token/register', rateLimit({ windowMs: 60 * 1000, max: 5, keyPrefix: 'platform-invite-register:' }), registerAndAcceptPlatformInvitation);
router.post('/platform-invitations/:token/accept', rateLimit({ windowMs: 60 * 1000, max: 10, keyPrefix: 'platform-invite-accept:' }), authenticate, acceptPlatformInvitation);

export default router;
