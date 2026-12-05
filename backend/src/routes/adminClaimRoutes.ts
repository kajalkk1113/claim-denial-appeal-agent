import { Router } from 'express';
import {
  getAdminClaim,
  getAdminClaimDocument,
  listAdminClaims,
  updateAdminClaimStatus,
} from '../controllers/adminClaimController';
import { authenticate, requireAdmin } from '../middleware/authenticate';

const router = Router();

router.use(authenticate, requireAdmin);
router.get('/', listAdminClaims);
router.get('/:id/document', getAdminClaimDocument);
router.patch('/:id/status', updateAdminClaimStatus);
router.get('/:id', getAdminClaim);

export default router;
