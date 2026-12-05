import { Router } from 'express';
import {
  getAdminAppeal,
  listAdminAppeals,
  markAdminAppealSubmitted,
  reviewAdminAppeal,
} from '../controllers/adminAppealController';
import { authenticate, requireAdmin } from '../middleware/authenticate';

const router = Router();

router.use(authenticate, requireAdmin);
router.get('/', listAdminAppeals);
router.get('/:id', getAdminAppeal);
router.patch('/:id/review', reviewAdminAppeal);
router.patch('/:id/status', markAdminAppealSubmitted);

export default router;
