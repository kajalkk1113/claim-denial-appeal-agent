import { Router } from 'express';
import {
  changeAdminPassword,
  getAdminSettings,
  updateAdminProfile,
} from '../controllers/adminSettingsController';
import { authenticate, requireAdmin, requireAdminRole } from '../middleware/authenticate';

const router = Router();

router.use(authenticate);
router.get('/', requireAdmin, getAdminSettings);
router.patch('/profile', requireAdmin, updateAdminProfile);
router.patch('/password', requireAdminRole, changeAdminPassword);

export default router;
